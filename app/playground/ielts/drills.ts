// Listening drills: the things IELTS Listening tests over and over (numbers, phone numbers, dates, times, prices and
// names spelled out). The text that is spoken is built here, in British style, and the right answer is kept beside it.
import { MONTHS } from "./check";
import type { Item, Rng } from "./vocab";

const int = (r: Rng, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const pick = <T,>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 0 to 99 in words: 47 is "forty-seven" */
export const below100 = (n: number): string => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
const below1000 = (n: number): string => (n < 100 ? below100(n) : `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${below100(n % 100)}` : ""}`);

/** A whole number the way it is said in Britain: 1,250 is "one thousand two hundred and fifty". */
export function spokenNumber(n: number): string {
    if (n < 1000) return below1000(n);
    const rest = n % 1000;
    return `${below1000(Math.floor(n / 1000))} thousand${rest ? (rest < 100 ? ` and ${below100(rest)}` : ` ${below1000(rest)}`) : ""}`;
}

/** Digits one by one, with "double" and "triple" for repeats and "oh" for 0, in groups: "07700 945312" */
export function spokenDigits(groups: string[]): string {
    const say = (d: string) => (d === "0" ? "oh" : ONES[Number(d)]);
    return groups
        .map((g) => {
            const out: string[] = [];
            for (let i = 0; i < g.length; ) {
                let run = 1;
                while (run < 3 && g[i + run] === g[i]) run++;
                out.push(run === 3 ? `triple ${say(g[i])}` : run === 2 ? `double ${say(g[i])}` : say(g[i]));
                i += run;
            }
            return out.join(" ");
        })
        .join(", ");
}

export const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth", "twenty-first", "twenty-second", "twenty-third", "twenty-fourth", "twenty-fifth", "twenty-sixth", "twenty-seventh", "twenty-eighth", "twenty-ninth", "thirtieth", "thirty-first"];

/** 1990 to 2030 the way it is said: "nineteen ninety-five", "two thousand and five", "twenty twenty-four" */
export function spokenYear(y: number): string {
    if (y < 2000) return `nineteen ${below100(y - 1900)}`;
    if (y < 2010) return y === 2000 ? "two thousand" : `two thousand and ${ONES[y - 2000]}`;
    return `twenty ${below100(y - 2000)}`;
}

export const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** "quarter to five", "twenty past three", "half past six", "seven o'clock" or "four forty-five" */
export function spokenTime(h: number, m: number, digital: boolean): string {
    const hw = (x: number) => ONES[((x + 11) % 12) + 1];
    if (m === 0) return `${hw(h)} o'clock`;
    if (digital) return `${hw(h)} ${m < 10 ? `oh ${ONES[m]}` : below100(m)}`;
    if (m === 30) return `half past ${hw(h)}`;
    if (m === 15) return `quarter past ${hw(h)}`;
    if (m === 45) return `quarter to ${hw(h + 1)}`;
    return m < 30 ? `${below100(m)} past ${hw(h)}` : `${below100(60 - m)} to ${hw(h + 1)}`;
}

/** £12.50 is "twelve pounds fifty". */
export function spokenPrice(pounds: number, pence: number): string {
    if (pounds === 0) return `${below100(pence)} pence`;
    return `${below100(pounds)} ${pounds === 1 ? "pound" : "pounds"}${pence ? ` ${below100(pence)}` : ""}`;
}

/** Letters one by one, with "double" for a repeated letter: "W, I, double L, I, A, M" */
export function spokenLetters(name: string): string {
    const L = name.toUpperCase().replace(/[^A-Z]/g, "");
    const out: string[] = [];
    for (let i = 0; i < L.length; i++) {
        if (L[i + 1] === L[i]) {
            out.push(`double ${L[i]}`);
            i++;
        } else out.push(L[i]);
    }
    return out.join(", ");
}

const SURNAMES = ["Brown", "Thompson", "Wilkinson", "Fitzgerald", "Kowalski", "Nguyen", "Hargreaves", "MacDonald", "Williams", "Abernathy", "Patterson", "Oyelaran", "Jankowski", "Cartwright", "Mulligan", "Zimmerman", "Pritchard", "Ellison", "Rasmussen", "Tennyson"];

export type DrillKind = "number" | "phone" | "date" | "time" | "price" | "spelling";
export const DRILLS: { kind: DrillKind; icon: string; title: string; blurb: string }[] = [
    { kind: "number", icon: "🔢", title: "Numbers", blurb: "Hundreds, thousands, decimals and percentages." },
    { kind: "phone", icon: "📞", title: "Phone numbers", blurb: "Digits with double, triple and oh." },
    { kind: "date", icon: "📅", title: "Dates", blurb: "The third of March, March the third, with years." },
    { kind: "time", icon: "⏰", title: "Times", blurb: "Quarter to five, twenty past three, four forty-five." },
    { kind: "price", icon: "💷", title: "Prices", blurb: "Twelve pounds fifty, ninety-nine pence." },
    { kind: "spelling", icon: "🔤", title: "Spelled names", blurb: "B, R, O, W, N and double letters." },
];

/** One listening question of the given kind. The audio is only what a speaker would say. */
export function makeDrill(kind: DrillKind, r: Rng, level = 1): Item {
    const say = (text: string) => [{ text, voice: 0 as const }];
    switch (kind) {
        case "number": {
            const t = int(r, 0, level > 1 ? 3 : 2);
            if (t === 0) {
                const n = int(r, 101, 999);
                return { id: `n:${n}`, kind: "type", prompt: "Listen and type the number.", audio: say(spokenNumber(n)), norm: "number", answers: [String(n)], explain: `You heard "${spokenNumber(n)}": ${n}.` };
            }
            if (t === 1) {
                const n = int(r, 1100, 9900);
                const shown = n.toLocaleString("en-GB");
                return { id: `n:${n}`, kind: "type", prompt: "Listen and type the number.", audio: say(spokenNumber(n)), norm: "number", answers: [String(n)], explain: `You heard "${spokenNumber(n)}": ${shown}.` };
            }
            if (t === 2) {
                const p = int(r, 5, 95);
                return { id: `pc:${p}`, kind: "type", prompt: "Listen and type the percentage.", audio: say(`${spokenNumber(p)} per cent`), norm: "number", answers: [String(p)], explain: `You heard "${spokenNumber(p)} per cent": ${p}%.` };
            }
            const a = int(r, 1, 49);
            const b = int(r, 1, 9);
            return { id: `d:${a}.${b}`, kind: "type", prompt: "Listen and type the number.", audio: say(`${spokenNumber(a)} point ${ONES[b]}`), norm: "number", answers: [`${a}.${b}`], explain: `You heard "${spokenNumber(a)} point ${ONES[b]}": ${a}.${b}.` };
        }
        case "phone": {
            const digits = (n: number) => Array.from({ length: n }, () => String(int(r, 0, 9))).join("");
            const groups = level > 1 ? [`07${digits(3)}`, digits(3), digits(3)] : [digits(3), digits(4)];
            // sometimes repeat a digit so "double" and "triple" are heard
            if (r() < 0.7) groups[0] = groups[0].slice(0, -2) + groups[0].slice(-3, -2).repeat(2);
            const all = groups.join("");
            return { id: `ph:${all}`, kind: "type", prompt: "Listen and type the phone number.", audio: say(spokenDigits(groups)), norm: "phone", answers: [all], explain: `You heard "${spokenDigits(groups)}": ${groups.join(" ")}.` };
        }
        case "date": {
            const mi = int(r, 0, 11);
            const d = int(r, 1, DAYS_IN_MONTH[mi]);
            const withYear = level > 1 || r() < 0.4;
            const y = int(r, 1990, 2030);
            const month = MONTHS[mi][0].toUpperCase() + MONTHS[mi].slice(1);
            const text = r() < 0.5 ? `the ${ORDINALS[d]} of ${month}` : `${month} the ${ORDINALS[d]}`;
            const spoken = withYear ? `${text}, ${spokenYear(y)}` : text;
            const answer = `${d} ${month}${withYear ? ` ${y}` : ""}`;
            return { id: `dt:${answer}`, kind: "type", prompt: withYear ? "Listen and type the date (day, month and year)." : "Listen and type the date (day and month).", audio: say(spoken), norm: "date", answers: [answer], explain: `You heard "${spoken}": ${answer}.` };
        }
        case "time": {
            const h = int(r, 1, 12);
            const m = pick(r, level > 1 ? [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 0] : [0, 15, 30, 45]);
            const spoken = spokenTime(h, m, r() < 0.3 && level > 1);
            const ans = `${h}:${m < 10 ? "0" : ""}${m}`;
            return { id: `tm:${ans}`, kind: "type", prompt: "Listen and type the time (like 4:45).", audio: say(spoken), norm: "time", answers: [ans], explain: `You heard "${spoken}": ${ans}.` };
        }
        case "price": {
            const pounds = int(r, level > 1 ? 1 : 2, level > 1 ? 99 : 40);
            const pence = pick(r, [0, 0, 50, 99, 25, 75, 45, 95]);
            const ans = `${pounds}.${pence < 10 ? "0" : ""}${pence}`;
            return { id: `pr:${ans}`, kind: "type", prompt: "Listen and type the price (in pounds).", audio: say(spokenPrice(pounds, pence)), norm: "price", answers: [ans], explain: `You heard "${spokenPrice(pounds, pence)}": £${ans}.` };
        }
        case "spelling": {
            const name = pick(r, level > 1 ? SURNAMES.slice(8) : SURNAMES);
            return { id: `sp:${name}`, kind: "type", prompt: "Listen to the letters and type the name.", audio: say(spokenLetters(name)), norm: "letters", answers: [name], explain: `You heard "${spokenLetters(name)}": ${name}.` };
        }
    }
}

export const makeDrillRound = (kind: DrillKind, r: Rng, n = 8): Item[] => {
    const seen = new Set<string>();
    return Array.from({ length: n }, (_, i) => {
        let q = makeDrill(kind, r, i < n / 2 ? 1 : 2);
        for (let t = 0; t < 20 && seen.has(q.id); t++) q = makeDrill(kind, r, i < n / 2 ? 1 : 2);
        seen.add(q.id);
        return q;
    });
};
