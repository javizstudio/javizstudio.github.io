// What the app is allowed to say out loud.
// Browser voices read letters by NAME ("bee", not the sound /b/), so the app never sends a bare sound to speech.
// It only speaks whole words: the keyword of a sound ("sun" for s), words, tricky words, sentences and short prompts.
import { GRAPHEMES, LEVELS, TRICKY_WORDS, WORD_LIST, type SentenceItem } from "./data";

/** Plain words used in the prompts and cheers. Every one is a real word. */
const PROMPT_WORDS = [
    "which", "letter", "is", "at", "the", "start", "middle", "end", "of", "this", "picture", "find", "has", "in", "its", "name", "tap", "each", "sound", "button", "then", "hear", "word", "say", "build", "put", "sounds", "boxes", "listen", "look", "yes", "no", "what", "can", "you", "see", "great", "job", "well", "done", "super", "good", "try", "again", "nearly", "it", "on", "meet", "new", "friend", "match", "show", "me", "one", "does", "with", "that", "answer", "question",
];

const lexicon = (() => {
    const set = new Set<string>(PROMPT_WORDS);
    for (const w of WORD_LIST) set.add(w.word);
    for (const g of GRAPHEMES) set.add(g.kw);
    for (const t of TRICKY_WORDS) set.add(t.toLowerCase());
    for (const l of LEVELS) for (const s of l.sentences ?? []) tokens(s.text).forEach((t) => set.add(t));
    return set;
})();

function tokens(text: string): string[] {
    return text.toLowerCase().match(/[a-z']+/g) ?? [];
}

/** Returns the text to speak, or null when it contains anything that is not a whole word we know. */
export function speechText(text: string): string | null {
    const t = tokens(text);
    if (t.length === 0) return null;
    return t.every((w) => lexicon.has(w)) ? text.trim() : null;
}

/** Tapping a sound button says its keyword, never the bare sound. */
export const soundButtonSpeech = (kw: string) => kw;
export const wordSpeech = (word: string) => word;
export const sentenceSpeech = (item: SentenceItem) => item.text;

export const letterPrompt = (pos: "start" | "middle" | "end") =>
    pos === "start" ? "Which letter does this word start with?" : pos === "end" ? "Which letter does this word end with?" : "Which letter is in the middle of this word?";
export const PICTURE_PROMPT = "Find the picture that has this letter in its name.";
export const BLEND_PROMPT = "Tap each sound button. Then hear the word.";
export const BUILD_PROMPT = "Listen. Put the sounds in the boxes.";
export const TRICKY_PROMPT = "Find the word you hear.";
export const SENTENCE_PROMPT = "Tap each word to hear it. Then answer the question.";
export const CHEERS = ["Great job!", "Well done!", "Super!", "Good job!"];
