"use client";

import { useState } from "react";
import { cleanWord, layoutWords, wordsOfSentence } from "../../phonics-friends/engine";
import { emojiOf, type SentenceItem } from "../../phonics-friends/data";
import { PALETTE, TRICKY_COLOR } from "./Art";

const W = 700;
const ROW_H = 104;

/** The picture for a sentence: one picture, or one picture standing on top of another. */
export function SceneArt({ scene }: { scene: SentenceItem["scene"] }) {
    return (
        <g>
            <rect x="170" y="6" width="360" height="236" rx="36" fill="#ecfeff" stroke="#67e8f9" strokeWidth="6" />
            {scene.length === 1 ? (
                <text x="350" y="160" textAnchor="middle" fontSize="130">
                    {emojiOf(scene[0])}
                </text>
            ) : (
                <>
                    <text x="350" y="108" textAnchor="middle" fontSize="92">
                        {emojiOf(scene[0])}
                    </text>
                    <rect x="260" y="118" width="180" height="8" rx="4" fill="#94a3b8" />
                    <text x="350" y="214" textAnchor="middle" fontSize="92">
                        {emojiOf(scene[1])}
                    </text>
                </>
            )}
        </g>
    );
}

/** The sentence as big tappable word cards under the picture. Tricky words are orange. */
export function SentenceArt({ item, tricky, heard, onWord }: { item: SentenceItem; tricky: string[]; heard: number[]; onWord: (index: number, word: string) => void }) {
    const words = wordsOfSentence(item.text);
    const lay = layoutWords(words, W - 20, 14, 30, 40, 100);
    const top = 262;
    // centre each row
    const rowWidth: Record<number, number> = {};
    for (const c of lay.cells) rowWidth[c.row] = Math.max(rowWidth[c.row] ?? 0, c.x + c.w);
    const height = top + lay.rows * ROW_H + 6;
    return (
        <svg viewBox={`0 0 ${W} ${height}`} xmlns="http://www.w3.org/2000/svg" className="mx-auto w-full select-none" style={{ maxWidth: W }} role="group" aria-label={item.text}>
            <SceneArt scene={item.scene} />
            {lay.cells.map((c, i) => {
                const clean = cleanWord(c.word);
                const isTricky = tricky.map((t) => t.toLowerCase()).includes(clean);
                const color = isTricky ? TRICKY_COLOR : PALETTE[3];
                const heardIt = heard.includes(i);
                const x = (W - rowWidth[c.row]) / 2 + c.x;
                const y = top + c.row * ROW_H;
                return (
                    <g
                        key={i}
                        role="button"
                        tabIndex={0}
                        aria-label={`Word ${c.word}`}
                        onClick={() => onWord(i, clean)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onWord(i, clean);
                            }
                        }}
                        style={{ cursor: "pointer", touchAction: "manipulation" }}
                    >
                        <rect x={x} y={y} width={c.w} height="88" rx="24" fill={heardIt ? color : "#ffffff"} stroke={color} strokeWidth="6" />
                        <text x={x + c.w / 2} y={y + 62} textAnchor="middle" fontSize="52" fontWeight="800" fill={heardIt ? "#ffffff" : "#1e1b4b"} fontFamily="system-ui, sans-serif">
                            {c.word}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

export function SentenceBoard({ item, tricky, onWord }: { item: SentenceItem; tricky: string[]; onWord: (word: string) => void }) {
    const [heard, setHeard] = useState<number[]>([]);
    return (
        <SentenceArt
            item={item}
            tricky={tricky}
            heard={heard}
            onWord={(i, w) => {
                setHeard((h) => (h.includes(i) ? h : [...h, i]));
                onWord(w);
            }}
        />
    );
}
