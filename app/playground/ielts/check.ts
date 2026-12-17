// Checking typed answers the way the IELTS Listening test does: spelling and numbers must be right,
// but capital letters, commas, spaces and the pound sign do not matter.

export type Norm = "text" | "number" | "time" | "date" | "phone" | "price" | "letters";

export const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** The one standard form of an answer, so "£12.5", "12.50" and "12.50 pounds" can be compared. Empty if it can't be read. */
export function canon(norm: Norm, raw: string): string {
    const s = raw.trim().toLowerCase();
    switch (norm) {
        case "letters":
            return s.replace(/[^a-z]/g, "");
        case "text":
            return s.replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/[^a-z0-9]/g, "");
        case "phone":
            return s.replace(/\D/g, "");
        case "number": {
            const t = s.replace(/[,%\s]/g, "");
            return /^\d+(\.\d+)?$/.test(t) ? String(Number(t)) : "";
        }
        case "price": {
            const pence = /^\d+(\.\d+)?\s*(p|pence)$/.test(s);
            const t = s.replace(/[£,\s]|pounds?|pence|p$/g, "");
            if (!/^\d+(\.\d+)?$/.test(t)) return "";
            const v = pence ? Number(t) / 100 : Number(t);
            return v.toFixed(2);
        }
        case "time": {
            const t = s.replace(/\s*(a\.?m\.?|p\.?m\.?)\s*$/, "").trim();
            const m = /^(\d{1,2})(?:[:.\s]?(\d{2}))?$/.exec(t);
            if (!m) return "";
            const h = Number(m[1]);
            const min = m[2] ?? "00";
            if (h > 24 || Number(min) > 59) return "";
            return `${((h + 11) % 12) + 1}:${min}`;
        }
        case "date": {
            const tokens = s.replace(/[,./]/g, " ").split(/\s+/).filter((x) => x && x !== "of" && x !== "the");
            const day = tokens.find((x) => /^\d{1,2}(st|nd|rd|th)?$/.test(x));
            const month = tokens.find((x) => x.length >= 3 && MONTHS.some((mo) => mo.startsWith(x)));
            const year = tokens.find((x) => /^\d{4}$/.test(x));
            if (!day || !month) return "";
            const mo = MONTHS.find((x) => x.startsWith(month))!.slice(0, 3);
            return `${Number(day.replace(/\D/g, ""))} ${mo}${year ? ` ${year}` : ""}`;
        }
    }
}

/** True if what was typed means the same as any accepted answer. */
export function matches(norm: Norm, answers: string[], typed: string): boolean {
    const c = canon(norm, typed);
    return c !== "" && answers.some((a) => canon(norm, a) === c);
}
