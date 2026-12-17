import { ORDINAL_WORDS } from "./generators";

/** The words a speaker should say for a question: symbols become words and pictures are left out. */
export function sayText(prompt: string): string {
    const isSum = /[=+−×÷]/.test(prompt) && /\d/.test(prompt) && !/[a-z]{4,}/i.test(prompt.replace(/\p{Extended_Pictographic}/gu, ""));
    return (isSum ? prompt.replace(/\?/g, " what") : prompt)
        .replace(/\p{Extended_Pictographic}/gu, "")
        .replace(/(\d+)(st|nd|rd|th)\b/g, (_, n: string) => ORDINAL_WORDS[Number(n) - 1] ?? n)
        .replace(/\$(\d+)/g, "$1 dollars")
        .replace(/−/g, " minus ")
        .replace(/\+/g, " plus ")
        .replace(/×/g, " times ")
        .replace(/÷/g, " divided by ")
        .replace(/=/g, " equals ")
        .replace(/\bam\b/g, "A M")
        .replace(/\bpm\b/g, "P M")
        .replace(/\bcm\b/g, "centimetres")
        .replace(/\s+/g, " ")
        .trim();
}
