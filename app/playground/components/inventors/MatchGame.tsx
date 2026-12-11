"use client";

import { useState } from "react";
import { isSolved, makeRound, starsFor, tryMatch, type Pair, type Round } from "../../inventors/match";
import { STORIES, storyById } from "../../inventors/stories";

const POOL: Pair[] = STORIES.filter((s) => s.matchWho).map((s) => ({ id: s.id, who: s.matchWho as string }));
const whoOf = (id: string) => POOL.find((p) => p.id === id)?.who ?? id;

/** "Who invented it?" Tap an invention, then tap the name that goes with it. */
export default function MatchGame({ onWin }: { onWin: () => void }) {
    const [seed, setSeed] = useState(1);
    const [round, setRound] = useState<Round>(() => makeRound(POOL, 1, 5));
    const [picked, setPicked] = useState<string | null>(null);
    const [note, setNote] = useState("Tap an invention. Then tap its inventor.");
    const solved = isSolved(round);

    const again = () => {
        const next = (Date.now() % 100000) + seed + 1;
        setSeed(next);
        setRound(makeRound(POOL, next, 5));
        setPicked(null);
        setNote("Tap an invention. Then tap its inventor.");
    };

    const tapCard = (card: string) => {
        if (!picked || solved) {
            setNote("First tap an invention on the left.");
            return;
        }
        const out = tryMatch(round, picked, card);
        setRound(out.round);
        if (out.ok) {
            setPicked(null);
            if (isSolved(out.round)) {
                setNote("You matched them all!");
                onWin();
            } else setNote("Yes! That is right.");
        } else {
            setNote("Not quite. Try another name.");
        }
    };

    return (
        <section aria-label="Who invented it?">
            <p className="text-lg font-semibold" aria-live="polite">
                {note}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="space-y-2">
                    {round.inventions.map((id) => {
                        const s = storyById(id);
                        const done = round.matched.includes(id);
                        return (
                            <button key={id} type="button" disabled={done} aria-pressed={picked === id} onClick={() => { setPicked(id); setNote("Now tap the inventor."); }} className={`card-pop flex w-full items-center gap-2 p-3 text-left ${picked === id ? "ring-4 ring-primary" : ""} ${done ? "opacity-60" : ""}`}>
                                <span aria-hidden="true" className="text-2xl">{s?.icon}</span>
                                <span className="font-bold">{s?.title}</span>
                                {done && <span aria-hidden="true" className="ml-auto">✅</span>}
                            </button>
                        );
                    })}
                </div>
                <div className="space-y-2">
                    {round.cards.map((id) => {
                        const done = round.matched.includes(id);
                        return (
                            <button key={id} type="button" disabled={done} onClick={() => tapCard(id)} className={`card-pop w-full p-3 text-left font-bold ${done ? "bg-accent opacity-60" : ""}`}>
                                {whoOf(id)}
                            </button>
                        );
                    })}
                </div>
            </div>
            {solved && (
                <div className="mt-4 rounded-2xl border-2 border-border bg-card p-4">
                    <p className="text-2xl font-extrabold">{"⭐".repeat(starsFor(round.wrong))} Well done!</p>
                    <p className="mt-1 text-muted-foreground">{round.wrong === 0 ? "Not one mistake!" : `${round.wrong} wrong ${round.wrong === 1 ? "try" : "tries"}. That is fine. Mistakes help us learn.`}</p>
                    <button type="button" onClick={again} className="btn-chunky btn-chunky-primary mt-3 px-5 py-2">
                        Play again
                    </button>
                </div>
            )}
            <p className="mt-4 rounded-xl bg-accent px-3 py-2 text-sm text-muted-foreground">
                Be careful: many inventions had lots of helpers. These names are the people most often told in stories. Read each story to see the whole picture.
            </p>
        </section>
    );
}
