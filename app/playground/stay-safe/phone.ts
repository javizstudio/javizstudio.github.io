// The pretend phone. It only works out what to show. It never dials, calls, or talks to any network.
import { SERVICE_NAME, numbersFor, type Country, type Service } from "./countries";

export const MAX_DIGITS = 4;

export function pressKey(digits: string, key: string): string {
    if (key === "del") return digits.slice(0, -1);
    if (/^[0-9]$/.test(key) && digits.length < MAX_DIGITS) return digits + key;
    return digits;
}

export type DialResult = { ok: boolean; kind: "ok" | "empty" | "wrong-number" | "wrong-service"; message: string };

/** What the pretend operator says after the call button is pressed */
export function dialResult(country: Country, digits: string, need: Service): DialResult {
    if (digits.length === 0) return { ok: false, kind: "empty", message: "Press the number keys first. Then press Call." };
    const known = country.numbers.find((n) => n.digits === digits);
    if (!known) {
        return { ok: false, kind: "wrong-number", message: `That is not an emergency number in ${country.name}. Check the number card and try again.` };
    }
    if (!known.services.includes(need)) {
        const right = numbersFor(country, need)
            .map((n) => n.digits)
            .join(" or ");
        return { ok: false, kind: "wrong-service", message: `${digits} is for ${known.note.toLowerCase()}. For ${SERVICE_NAME[need]}, use ${right}.` };
    }
    return { ok: true, kind: "ok", message: "Ring ring! The pretend operator answers." };
}
