"use client";

import { useState } from "react";
import { COLOURS, DIRECTIONS, SHAPES, seqHint, type Item, type SeqPuzzle } from "../../logic-lab/sequences";
import { sfx } from "../../logic-lab/sound";
import { ItemTile } from "./glyphs";
import { BoardBar, HintNote, pill, type BoardProps } from "./shared";

const describe = (i: Item) => `${i.count} ${COLOURS[i.colour]} ${SHAPES[i.shape]}${i.count > 1 ? "s" : ""}${i.shape === 4 ? ` pointing ${DIRECTIONS[i.rot]}` : ""}`;

export function SequenceScene({ puzzle, wrong = [], removed = [], right = false, onPick }: { puzzle: SeqPuzzle; wrong?: number[]; removed?: number[]; right?: boolean; onPick?: (i: number) => void }) {
    const tile = "size-16 sm:size-20";
    const options = (
        <div className={`grid w-full gap-3 ${puzzle.kind === "odd" ? "grid-cols-3 sm:grid-cols-3" : "grid-cols-4"}`} role="group" aria-label="Choices">
            {puzzle.options.map((o, i) => {
                const isRight = right && i === puzzle.answer;
                const isWrong = wrong.includes(i);
                const gone = removed.includes(i) && !isRight;
                return (
                    <button
                        key={i}
                        type="button"
                        disabled={!onPick || right || isWrong || gone}
                        onClick={() => onPick?.(i)}
                        aria-label={describe(o)}
                        className={`relative flex aspect-square items-center justify-center rounded-3xl border-4 p-1 transition ${isRight ? "border-[#22c55e] bg-[#dcfce7]" : isWrong ? "border-[#fca5a5] bg-[#fee2e2] opacity-60" : gone ? "border-dashed border-[#cbd5e1] bg-muted opacity-40" : "border-[#1e293b] bg-card hover:-translate-y-0.5 hover:bg-accent"}`}
                    >
                        <ItemTile item={o} label={describe(o)} className="size-full" />
                        {(isWrong || gone) && <span className="absolute text-4xl font-extrabold text-[#ef4444]" aria-hidden="true">✕</span>}
                    </button>
                );
            })}
        </div>
    );
    if (puzzle.kind === "odd") return options;
    return (
        <div className="flex w-full flex-col items-center gap-4">
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-3xl bg-[#f1f5f9] p-3" role="list" aria-label="The pattern so far">
                {puzzle.items.map((it, i) => (
                    <span key={i} role="listitem" className="rounded-2xl border-2 border-[#cbd5e1] bg-white">
                        <ItemTile item={it} label={describe(it)} className={tile} />
                    </span>
                ))}
                <span role="listitem" className={`${tile} flex items-center justify-center rounded-2xl border-4 border-dashed border-[#f97316] bg-[#fff7ed] text-3xl font-extrabold text-[#f97316]`} aria-label="What comes next?">
                    {right ? <ItemTile item={puzzle.options[puzzle.answer]} label={describe(puzzle.options[puzzle.answer])} className="size-full" /> : "?"}
                </span>
            </div>
            {options}
        </div>
    );
}

export default function SequenceBoard({ puzzle, sound, onSolved }: BoardProps<SeqPuzzle[]>) {
    const [index, setIndex] = useState(0);
    const [wrong, setWrong] = useState<number[]>([]);
    const [removed, setRemoved] = useState<number[]>([]);
    const [hintLevel, setHintLevel] = useState(0);
    const [note, setNote] = useState("");
    const [right, setRight] = useState(false);
    const [cost, setCost] = useState(0);
    const [finished, setFinished] = useState(false);

    const q = puzzle[index];
    const title = q.kind === "next" ? "What comes next?" : "Which one is the odd one out?";

    function pick(i: number) {
        if (right) return;
        if (i === q.answer) {
            setRight(true);
            setNote("");
            sfx.chime(sound);
        } else {
            setWrong((w) => [...w, i]);
            setCost((c) => c + 1);
            setNote("Not quite. Look again and try another one.");
            sfx.oops(sound);
        }
    }

    function hint() {
        if (right) return;
        const h = seqHint(q, hintLevel, [...removed, ...wrong]);
        setHintLevel((l) => l + 1);
        setCost((c) => c + 1);
        setNote(h.text);
        if (h.remove !== undefined) setRemoved((r) => [...r, h.remove as number]);
    }

    function next() {
        if (index + 1 >= puzzle.length) {
            setFinished(true);
            sfx.fanfare(sound);
            onSolved(cost);
            return;
        }
        setIndex(index + 1);
        setWrong([]);
        setRemoved([]);
        setHintLevel(0);
        setNote("");
        setRight(false);
        sfx.click(sound);
    }

    if (finished) return <p className="text-center text-lg font-extrabold text-[#16a34a]">All {puzzle.length} puzzles done!</p>;
    return (
        <div className="flex w-full max-w-xl flex-col items-center gap-3">
            <p className="text-sm font-bold text-muted-foreground">
                Puzzle {index + 1} of {puzzle.length}
            </p>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div className="h-full bg-[#22c55e] transition-all" style={{ width: `${(index / puzzle.length) * 100}%` }} />
            </div>
            <h3 className="text-xl font-extrabold">{title}</h3>
            <SequenceScene puzzle={q} wrong={wrong} removed={removed} right={right} onPick={pick} />
            <BoardBar onHint={hint} hintDisabled={right} />
            <HintNote text={right ? "" : note} />
            {right && (
                <div className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-[#86efac] bg-[#f0fdf4] p-3 text-center">
                    <p className="font-extrabold text-[#15803d]">Yes! Here is the rule:</p>
                    <p className="text-base">{q.explain}</p>
                    <button type="button" onClick={next} className={`${pill} !border-[#16a34a] !bg-[#16a34a] !text-white hover:!bg-[#15803d]`}>
                        {index + 1 >= puzzle.length ? "Finish ⭐" : "Next puzzle →"}
                    </button>
                </div>
            )}
        </div>
    );
}
