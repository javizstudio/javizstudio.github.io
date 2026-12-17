"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { GRAPHEME_BY_ID, emojiOf } from "../../phonics-friends/data";
import { blendDone, isRightChoice, isRightYesNo, tapSound, type Question } from "../../phonics-friends/engine";
import { BLEND_PROMPT, BUILD_PROMPT, PICTURE_PROMPT, SENTENCE_PROMPT, TRICKY_PROMPT, letterPrompt, soundButtonSpeech } from "../../phonics-friends/speech";
import type { AudioApi } from "./audio";
import { MeetArt, TRICKY_COLOR } from "./Art";
import { BuildBoard } from "./BuildBoard";
import { SentenceBoard } from "./SentenceBoard";
import { SoundBar } from "./SoundBar";

export type QProps = { audio: AudioApi; trickyKnown: string[]; onRight: () => void; onWrong: () => void };

const BIG_BTN = "flex min-h-28 flex-1 items-center justify-center rounded-3xl border-4 bg-white px-2 py-3 font-extrabold text-[#1e1b4b] shadow-[0_6px_0_0_#c7d2fe] transition active:translate-y-1 active:shadow-none sm:min-h-36";

/** Say the prompt once when a question appears. */
function useSayOnStart(text: string, audio: AudioApi) {
    const say = useEffectEvent(() => audio.speak(text));
    useEffect(() => {
        const t = setTimeout(() => say(), 350);
        return () => clearTimeout(t);
    }, []);
}

/** Three big choices. Wrong ones fade and wiggle, the right one turns green. */
function ChoiceRow({ q, render, sayFor, audio, onRight, onWrong, small }: { q: Question; render: (i: number) => React.ReactNode; sayFor: (i: number) => string; audio: AudioApi; onRight: () => void; onWrong: () => void; small?: boolean }) {
    const [wrongs, setWrongs] = useState<number[]>([]);
    const [right, setRight] = useState<number | null>(null);
    const n = q.kind === "letter" || q.kind === "picture" || q.kind === "blend" || q.kind === "tricky" ? q.options.length : 0;
    const pick = (i: number) => {
        if (right !== null) {
            audio.speak(sayFor(i));
            return;
        }
        audio.speak(sayFor(i));
        if (isRightChoice(q, i)) {
            audio.tone("chime");
            setRight(i);
            onRight();
        } else {
            audio.tone("boop");
            setWrongs((w) => (w.includes(i) ? w : [...w, i]));
            onWrong();
        }
    };
    return (
        <div className="mt-4 flex gap-3 sm:gap-5" role="group" aria-label="Choices">
            {Array.from({ length: n }, (_, i) => {
                const isWrong = wrongs.includes(i);
                const isRight = right === i;
                return (
                    <button
                        key={i}
                        type="button"
                        onClick={() => pick(i)}
                        aria-label={sayFor(i)}
                        className={`${BIG_BTN} ${small ? "text-4xl sm:text-5xl" : "text-6xl sm:text-7xl"} ${isRight ? "animate-wiggle border-green-500 bg-green-100" : isWrong ? "border-slate-300 opacity-40" : "border-indigo-300"}`}
                    >
                        {render(i)}
                    </button>
                );
            })}
        </div>
    );
}

export function MeetCard({ g, audio }: { g: string; audio: AudioApi }) {
    const info = GRAPHEME_BY_ID[g];
    return (
        <div>
            <MeetArt info={info} />
            <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
                <button type="button" onClick={() => audio.speak(soundButtonSpeech(info.kw))} className="btn-chunky btn-chunky-sunny min-h-16 text-2xl">
                    🔊 Hear &ldquo;{info.kw}&rdquo;
                </button>
            </div>
            <p className="mt-3 text-center text-base font-semibold text-muted-foreground">
                {info.g} as in {info.kw}. A grown-up can say the pure sound too.
            </p>
        </div>
    );
}

export function LetterView({ q, audio, onRight, onWrong }: QProps & { q: Extract<Question, { kind: "letter" }> }) {
    useSayOnStart(q.word, audio);
    return (
        <div>
            <p className="text-center text-xl font-bold">{letterPrompt(q.pos)}</p>
            <div className="mt-3 flex flex-col items-center gap-2">
                <div className="flex h-44 w-full max-w-sm items-center justify-center rounded-3xl border-4 border-indigo-200 bg-white text-9xl" aria-label={q.word}>
                    {emojiOf(q.word)}
                </div>
                <button type="button" onClick={() => audio.speak(q.word)} className="btn-chunky btn-chunky-sunny min-h-14">
                    🔊 {q.word}
                </button>
            </div>
            <ChoiceRow q={q} audio={audio} onRight={onRight} onWrong={onWrong} render={(i) => <span className={q.options[i].length > 2 ? "text-5xl" : ""}>{q.options[i]}</span>} sayFor={() => q.word} />
        </div>
    );
}

export function PictureView({ q, audio, onRight, onWrong }: QProps & { q: Extract<Question, { kind: "picture" }> }) {
    useSayOnStart(PICTURE_PROMPT, audio);
    return (
        <div>
            <p className="text-center text-xl font-bold">{PICTURE_PROMPT}</p>
            <div className="mt-3 flex justify-center">
                <div className="flex h-40 w-56 items-center justify-center rounded-3xl border-4 border-indigo-200 bg-white text-8xl font-extrabold text-[#4f46e5]">{q.grapheme}</div>
            </div>
            <ChoiceRow q={q} audio={audio} onRight={onRight} onWrong={onWrong} render={(i) => emojiOf(q.options[i])} sayFor={(i) => q.options[i]} />
        </div>
    );
}

export function BlendView({ q, audio, onRight, onWrong }: QProps & { q: Extract<Question, { kind: "blend" }> }) {
    const [state, setState] = useState({ tapped: 0 });
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current);
        },
        [],
    );
    useSayOnStart(BLEND_PROMPT, audio);
    const total = q.parts.length;
    const done = blendDone(state, total);
    const tap = (i: number) => {
        const next = tapSound(state, i, total);
        if (next === state) {
            audio.tone("tap");
            return;
        }
        setState(next);
        audio.tone("pop");
        audio.speak(soundButtonSpeech(GRAPHEME_BY_ID[q.parts[i]].kw), true);
        if (blendDone(next, total)) {
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => audio.speak(q.word), 900);
        }
    };
    return (
        <div>
            <p className="text-center text-xl font-bold">{done ? "Now which picture is it?" : "Tap the sound buttons, one by one."}</p>
            <div className="mt-2">
                <SoundBar parts={q.parts} tapped={state.tapped} onTap={tap} />
            </div>
            {done ? (
                <>
                    <div className="mt-1 flex items-center justify-center gap-3">
                        <span className="text-5xl font-extrabold text-[#4f46e5]">{q.word}</span>
                        <button type="button" onClick={() => audio.speak(q.word)} className="btn-chunky btn-chunky-sunny min-h-14" aria-label={`Hear ${q.word}`}>
                            🔊
                        </button>
                    </div>
                    <ChoiceRow q={q} audio={audio} onRight={onRight} onWrong={onWrong} render={(i) => emojiOf(q.options[i])} sayFor={(i) => q.options[i]} />
                </>
            ) : (
                <p className="mt-2 text-center text-base font-semibold text-muted-foreground">Each button says a word that starts with that sound.</p>
            )}
        </div>
    );
}

export function BuildView({ q, audio, onRight, onWrong }: QProps & { q: Extract<Question, { kind: "build" }> }) {
    useSayOnStart(q.word, audio);
    return (
        <div>
            <p className="text-center text-xl font-bold">{BUILD_PROMPT}</p>
            <div className="mt-2 flex items-center justify-center gap-4">
                <span className="text-8xl" aria-label={q.word}>
                    {emojiOf(q.word)}
                </span>
                <button type="button" onClick={() => audio.speak(q.word)} className="btn-chunky btn-chunky-sunny min-h-16 text-2xl" aria-label={`Hear ${q.word}`}>
                    🔊 Hear it
                </button>
            </div>
            <BuildBoard
                q={q}
                onRight={() => {
                    audio.tone("chime");
                    audio.speak(q.word);
                    onRight();
                }}
                onWrong={() => {
                    audio.tone("boop");
                    onWrong();
                }}
                onChange={() => audio.tone("tap")}
            />
        </div>
    );
}

export function TrickyView({ q, audio, onRight, onWrong }: QProps & { q: Extract<Question, { kind: "tricky" }> }) {
    const [flash, setFlash] = useState(true);
    useSayOnStart(q.word, audio);
    useEffect(() => {
        if (!flash) return;
        const t = setTimeout(() => setFlash(false), 2600);
        return () => clearTimeout(t);
    }, [flash]);
    return (
        <div>
            <p className="text-center text-xl font-bold">{flash ? "Look at the word!" : TRICKY_PROMPT}</p>
            <div className="mt-3 flex justify-center">
                <div
                    className="flex h-44 w-full max-w-sm items-center justify-center rounded-3xl border-4 bg-white text-8xl font-extrabold"
                    style={{ borderColor: TRICKY_COLOR, color: flash ? "#1e1b4b" : "#cbd5e1" }}
                    aria-label={flash ? q.word : "Hidden word"}
                >
                    {flash ? q.word : "?"}
                </div>
            </div>
            <div className="mt-2 flex justify-center gap-3">
                <button type="button" onClick={() => audio.speak(q.word)} className="btn-chunky btn-chunky-sunny min-h-14">
                    🔊 Hear it
                </button>
                {!flash && (
                    <button type="button" onClick={() => setFlash(true)} className="btn-chunky btn-chunky-sunny min-h-14">
                        👀 Show again
                    </button>
                )}
            </div>
            {!flash && <ChoiceRow q={q} audio={audio} onRight={onRight} onWrong={onWrong} small render={(i) => q.options[i]} sayFor={(i) => q.options[i]} />}
        </div>
    );
}

export function SentenceView({ q, audio, trickyKnown, onRight, onWrong }: QProps & { q: Extract<Question, { kind: "sentence" }> }) {
    const [wrongPick, setWrongPick] = useState<boolean | null>(null);
    const [rightPick, setRightPick] = useState<boolean | null>(null);
    useSayOnStart(SENTENCE_PROMPT, audio);
    const answer = (yes: boolean) => {
        if (rightPick !== null) return;
        if (isRightYesNo(q, yes)) {
            audio.tone("chime");
            setRightPick(yes);
            onRight();
        } else {
            audio.tone("boop");
            setWrongPick(yes);
            onWrong();
        }
    };
    return (
        <div>
            <p className="text-center text-xl font-bold">Tap each word to hear it.</p>
            <SentenceBoard item={q.item} tricky={trickyKnown} onWord={(w) => audio.speak(w)} />
            <div className="mt-3 flex justify-center">
                <button type="button" onClick={() => audio.speak(q.item.text)} className="btn-chunky btn-chunky-sunny min-h-14">
                    🔊 Read it to me
                </button>
            </div>
            <div className="mt-4 flex gap-3 sm:gap-5">
                {[true, false].map((yes) => (
                    <button
                        key={String(yes)}
                        type="button"
                        onClick={() => answer(yes)}
                        className={`${BIG_BTN} text-4xl ${rightPick === yes ? "animate-wiggle border-green-500 bg-green-100" : wrongPick === yes ? "border-slate-300 opacity-40" : "border-indigo-300"}`}
                    >
                        {yes ? "👍 Yes" : "👎 No"}
                    </button>
                ))}
            </div>
        </div>
    );
}
