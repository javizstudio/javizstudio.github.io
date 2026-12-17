// Password strength maths for Security Lab. Everything here is an ESTIMATE under stated assumptions:
// the password is chosen uniformly at random from the pool, and the attacker tries guesses at a fixed rate.
// A password a person invented ("Summer2024!") is far weaker than this maths says, because people are not random.

export type SetId = "lower" | "upper" | "digits" | "symbols";

export const SETS: Record<SetId, { label: string; size: number; example: string }> = {
    lower: { label: "a to z", size: 26, example: "abc" },
    upper: { label: "A to Z", size: 26, example: "ABC" },
    digits: { label: "0 to 9", size: 10, example: "123" },
    // ! " # $ % & ' ( ) * + , - . / : ; < = > ? @ [ \ ] ^ _ ` { | } ~
    symbols: { label: "symbols", size: 32, example: "!?#" },
};

/** The size of the word list for passphrases. A "dice list" has 6^5 = 7776 words. */
export const WORD_LIST_SIZE = 7776;

export function poolSize(sets: readonly SetId[]): number {
    return [...new Set(sets)].reduce((n, s) => n + SETS[s].size, 0);
}

/** Bits of entropy of a random string: length * log2(pool). */
export function bitsChars(length: number, sets: readonly SetId[]): number {
    const pool = poolSize(sets);
    if (length <= 0 || pool <= 1) return 0;
    return length * Math.log2(pool);
}

/** Bits of entropy of a passphrase of random words. */
export function bitsWords(words: number, listSize = WORD_LIST_SIZE): number {
    return words <= 0 ? 0 : words * Math.log2(listSize);
}

/** Average seconds to find the password: an attacker meets it, on average, after trying half of all possibilities. */
export function averageCrackSeconds(bits: number, guessesPerSecond: number): number {
    if (bits <= 0) return 0;
    return Math.pow(2, bits - 1) / guessesPerSecond;
}

/** Illustrative guess rates. They are assumptions, not measurements, and real numbers change with hardware and hash. */
export const RATES = [
    { id: "online", label: "Online login form with rate limits", perSecond: 100 },
    { id: "slow", label: "Stolen database, slow hash (bcrypt or Argon2, well tuned)", perSecond: 10_000 },
    { id: "fast", label: "Stolen database, fast unsalted hash (MD5, SHA-1) on a GPU rig", perSecond: 10_000_000_000 },
] as const;

export type RateId = (typeof RATES)[number]["id"];

const MIN = 60;
const HOUR = 3600;
const DAY = 86400;
export const YEAR = 365.25 * DAY;
export const UNIVERSE_YEARS = 13.8e9;

export function formatDuration(seconds: number): string {
    if (!(seconds >= 0.001)) return "less than a millisecond";
    if (seconds < 1) return "less than a second";
    if (seconds < MIN) return `${Math.round(seconds)} seconds`;
    if (seconds < HOUR) return `${Math.round(seconds / MIN)} minutes`;
    if (seconds < DAY) return `${Math.round(seconds / HOUR)} hours`;
    if (seconds < YEAR) return `${Math.round(seconds / DAY)} days`;
    const years = seconds / YEAR;
    if (years > UNIVERSE_YEARS) return "longer than the age of the universe";
    if (years < 1000) return `${Math.round(years)} years`;
    if (years < 1e6) return `${Math.round(years / 1e3)} thousand years`;
    if (years < 1e9) return `${Math.round(years / 1e6)} million years`;
    return `${(years / 1e9).toFixed(1)} billion years`;
}

/** The buckets used by the "crack time" mission. */
export const BUCKETS = ["under a minute", "under a day", "under a year", "under a century", "longer than a century"] as const;

export function bucketOf(seconds: number): number {
    if (seconds < MIN) return 0;
    if (seconds < DAY) return 1;
    if (seconds < YEAR) return 2;
    if (seconds < 100 * YEAR) return 3;
    return 4;
}

export function formatBits(bits: number): string {
    return `${(Math.round(bits * 10) / 10).toFixed(1)} bits`;
}
